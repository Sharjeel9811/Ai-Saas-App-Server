//MiddleWare to check the user data and the the plan

import { clerkClient } from "@clerk/express";

export const auth=async(req,res,next)=>{

  try {
    // Get userId from Clerk auth
    const {userId}=req.auth();

    if(!userId){
      return res.status(401).json({ message: "Unauthorized - No user found" });
    }

    const user=await clerkClient.users.getUser(userId);

    // Check if user has premium plan in metadata
    const isPremium=user.publicMetadata?.plan === 'premium';

    req.userId=userId;
    req.plan=isPremium ? 'premium' : 'free';

    // Track free usage
    if(!isPremium){
      req.free_usage=user.privateMetadata?.free_usage || 0;
    }else{
      req.free_usage=0;
    }

    next();

  } catch (error) {
    console.log("Auth middleware error:", error);
    return res.status(401).json({ message: "Authentication failed", error: error.message });
  }
}



