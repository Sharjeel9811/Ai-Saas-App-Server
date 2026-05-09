

import { clerkClient } from "@clerk/express";
import OpenAI from "openai";
import sql from "../configs/Database.js";

const AI = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  defaultHeaders: {
    "HTTP-Referer": "http://localhost:5173",
    "X-Title": "AI Saas App",
  },
});

const ensureOpenRouterConfigured = (res) => {
  if (!process.env.OPENROUTER_API_KEY) {
    res.status(500).json({
      success: false,
      message: "OPENROUTER_API_KEY is not configured on the server.",
    });
    return false;
  }

  return true;
};

const getPlanUsage = (req) => ({
  userId: req.userId,
  plan: req.plan || "free",
  freeUsage: req.free_usage || 0,
});

const generateCompletion = async ({ prompt, maxTokens }) => {
  const response = await AI.chat.completions.create({
    model: process.env.OPENROUTER_MODEL || "openai/gpt-4o",
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
    temperature: 0.7,
    max_tokens: maxTokens,
  });

  return response.choices[0].message.content || "";
};

const incrementFreeUsage = async (userId, freeUsage) => {
  await clerkClient.users.updateUserMetadata(userId, {
    privateMetadata: {
      free_usage: freeUsage + 1,
    },
  });
};

const hasFreeUsageLimit = (plan, freeUsage) => plan !== "premium" && freeUsage >= 10;

const buildImagePrompt = (prompt, style) => {
  const trimmedPrompt = prompt?.trim();
  const trimmedStyle = style?.trim();

  if (!trimmedPrompt) {
    return "";
  }

  if (!trimmedStyle) {
    return `${trimmedPrompt}, high detail`;
  }

  return `${trimmedPrompt}, ${trimmedStyle.toLowerCase()} style, high detail`;
};

const removeObjectCache = new Map();
const REMOVE_OBJECT_CACHE_TTL_MS = 30 * 60 * 1000;
const REMOVE_OBJECT_REQUEST_TIMEOUT_MS = 45 * 1000;

const getCachedRemoveObject = (cacheKey) => {
  const cachedEntry = removeObjectCache.get(cacheKey);

  if (!cachedEntry) {
    return null;
  }

  if (Date.now() - cachedEntry.createdAt > REMOVE_OBJECT_CACHE_TTL_MS) {
    removeObjectCache.delete(cacheKey);
    return null;
  }

  return cachedEntry;
};

const setCachedRemoveObject = (cacheKey, contentType, imageBuffer) => {
  removeObjectCache.set(cacheKey, {
    createdAt: Date.now(),
    contentType,
    imageBuffer,
  });

  if (removeObjectCache.size > 25) {
    const oldestKey = removeObjectCache.keys().next().value;
    if (oldestKey) {
      removeObjectCache.delete(oldestKey);
    }
  }
};

export const GenerateArticle = async (req, res) => {
  try {
    if (!ensureOpenRouterConfigured(res)) {
      return;
    }

    const { userId, plan, freeUsage } = getPlanUsage(req);
    const { prompt, lenght, length, topic } = req.body;
    const targetLength = lenght || length || "short";

    // Free usage limit removed - all users have unlimited access

    const lengthTokens = {
      short: 300,
      medium: 700,
      long: 1200,
    };

    const finalPrompt = prompt || `Write an article about ${topic || "the requested topic"}.`;
    const content = await generateCompletion({
      prompt: `${finalPrompt}\n\nWrite the article in a ${targetLength} format. Return only the article text.`,
      maxTokens: lengthTokens[targetLength] || 300,
    });

    await sql`INSERT INTO creations (user_id,prompt,content,type) VALUES (${userId},${finalPrompt},${content},'article')`;

    if (plan !== "premium") {
      await incrementFreeUsage(userId, freeUsage);
    }

    return res.json({
      success: true,
      content,
    });
  } catch (error) {
    console.log(error);

    if (error.status === 429) {
      return res.status(429).json({
        success: false,
        message: "API rate limit exceeded. Please wait a moment and try again.",
        retryAfter: error.headers?.["retry-after"] || 60,
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const GenerateBlogTitles = async (req, res) => {
  try {
    if (!ensureOpenRouterConfigured(res)) {
      return;
    }

    const { userId, plan, freeUsage } = getPlanUsage(req);
    const { keyword, category } = req.body;

    if (!keyword) {
      return res.status(400).json({
        success: false,
        message: "keyword is required.",
      });
    }

    // Free usage limit removed - all users have unlimited access

    const prompt = `Generate 10 catchy blog titles for the keyword "${keyword}" in the ${category || "General"} category. Return only a numbered list.`;
    const content = await generateCompletion({
      prompt,
      maxTokens: 250,
    });

    await sql`INSERT INTO creations (user_id,prompt,content,type) VALUES (${userId},${prompt},${content},'blog-title')`;

    if (plan !== "premium") {
      await incrementFreeUsage(userId, freeUsage);
    }

    return res.json({
      success: true,
      content,
    });
  } catch (error) {
    console.log(error);

    if (error.status === 429) {
      return res.status(429).json({
        success: false,
        message: "API rate limit exceeded. Please wait a moment and try again.",
        retryAfter: error.headers?.["retry-after"] || 60,
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const ReviewResume = async (req, res) => {
  try {
    if (!ensureOpenRouterConfigured(res)) {
      return;
    }

    const { userId, plan, freeUsage } = getPlanUsage(req);
    const { resumeText, reviewType, focusArea, additionalInfo, fileName } = req.body;

    if (!resumeText) {
      return res.status(400).json({
        success: false,
        message: "resumeText is required.",
      });
    }

    // Free usage limit removed - all users have unlimited access

    const getReviewTypeGuidance = (type) => {
      const guidance = {
        'General': 'Provide balanced feedback suitable for any job application.',
        'Technical': 'Focus heavily on technical skills, certifications, and technical project experience.',
        'Creative': 'Emphasize creative portfolio, unique accomplishments, and visual presentation of ideas.',
        'Executive': 'Highlight leadership experience, strategic achievements, and management capabilities.',
        'Entry Level': 'Focus on education, internships, and foundational skills; be encouraging and constructive.'
      };
      return guidance[type] || guidance['General'];
    };

    const getFocusAreaGuidance = (area) => {
      const guidance = {
        'Content': 'Deeply analyze the relevance and quality of work experience, projects, and achievements. Is the content compelling and ATS-friendly?',
        'Formatting': 'Evaluate resume structure, layout, spacing, font choices, consistency, and visual hierarchy.',
        'Grammar': 'Check for spelling, grammar, punctuation, and professional language. Look for consistency in tense and formatting.',
        'Keywords': 'Analyze if the resume includes industry-specific keywords, skills, and terms relevant to the target role.',
        'Overall': 'Provide comprehensive feedback across all areas - content, formatting, grammar, and keywords.'
      };
      return guidance[area] || guidance['Overall'];
    };

    const prompt = `You are an expert resume reviewer specializing in: ${getReviewTypeGuidance(reviewType)}\n\n` +
      `PRIMARY FOCUS: ${getFocusAreaGuidance(focusArea)}\n\n` +
      `Resume Analysis Details:\n` +
      `- File: ${fileName || 'Unknown'}\n` +
      `- Additional context: ${additionalInfo || 'None'}\n\n` +
      `Resume text:\n${resumeText}\n\n` +
      `Provide targeted feedback based on the above focus area and review type. Include these sections:\n` +
      `1. Analysis (focused on: ${focusArea})\n` +
      `2. Strengths (related to: ${reviewType})\n` +
      `3. Weaknesses (related to: ${focusArea})\n` +
      `4. Specific improvements (for ${reviewType} position with focus on ${focusArea})\n` +
      `5. A score out of 10 (based on: ${focusArea})\n\n` +
      `Be specific and actionable. Return only the review.`;

    const content = await generateCompletion({
      prompt,
      maxTokens: 600,
    });

    await sql`INSERT INTO creations (user_id,prompt,content,type) VALUES (${userId},${prompt},${content},'resume-review')`;

    if (plan !== "premium") {
      await incrementFreeUsage(userId, freeUsage);
    }

    return res.json({
      success: true,
      content,
    });
  } catch (error) {
    console.log(error);

    if (error.status === 429) {
      return res.status(429).json({
        success: false,
        message: "API rate limit exceeded. Please wait a moment and try again.",
        retryAfter: error.headers?.["retry-after"] || 60,
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const GenerateImage = async (req, res) => {
  try {
    const { prompt: queryPrompt, style: queryStyle } = req.query;
    const { prompt: bodyPrompt, style: bodyStyle } = req.body || {};
    const prompt = queryPrompt || bodyPrompt;
    const style = queryStyle || bodyStyle;
    const finalPrompt = buildImagePrompt(prompt, style);

    if (!finalPrompt) {
      return res.status(400).json({
        success: false,
        message: "prompt is required.",
      });
    }

    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(finalPrompt)}?width=1024&height=1024&nologo=true&seed=${Date.now()}`;
    const response = await fetch(imageUrl);

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: "Failed to generate image.",
      });
    }

    const contentType = response.headers.get("content-type") || "image/jpeg";
    const imageBuffer = Buffer.from(await response.arrayBuffer());

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    return res.send(imageBuffer);
  } catch (error) {
    console.log(error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to generate image.",
    });
  }
};

export const RemoveObject = async (req, res) => {
  try {
    const { prompt: queryPrompt, quality: queryQuality } = req.query;
    const { prompt: bodyPrompt, quality: bodyQuality } = req.body || {};
    const prompt = queryPrompt || bodyPrompt;
    const quality = queryQuality || bodyQuality || 'Standard';

    const finalPrompt = `${(prompt || 'remove the unwanted object from the scene').trim()}, clean realistic photo, ${String(quality).toLowerCase()} detail`;
    const cacheKey = finalPrompt.toLowerCase();
    const cachedResult = getCachedRemoveObject(cacheKey);

    if (cachedResult) {
      res.setHeader('Content-Type', cachedResult.contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Cache', 'HIT');
      return res.send(cachedResult.imageBuffer);
    }

    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(finalPrompt)}?width=1024&height=1024&nologo=true&seed=${Date.now()}`;
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), REMOVE_OBJECT_REQUEST_TIMEOUT_MS);

    const response = await fetch(imageUrl, {
      signal: abortController.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: 'Failed to remove object.',
      });
    }

    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const imageBuffer = Buffer.from(await response.arrayBuffer());

    setCachedRemoveObject(cacheKey, contentType, imageBuffer);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Cache', 'MISS');
    return res.send(imageBuffer);
  } catch (error) {
    console.log(error);

    if (error?.name === 'AbortError') {
      return res.status(504).json({
        success: false,
        message: 'Remove Object took too long. Please try again.',
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to remove object.',
    });
  }
};
