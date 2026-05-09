


//AI Routes

import express from 'express';
import { GenerateArticle, GenerateBlogTitles, GenerateImage, RemoveObject, ReviewResume } from '../Controller/AIController.js';
import { auth } from '../Middleware/Auth.js';


const AiRouter=express.Router();

AiRouter.post('/generate-article',auth,GenerateArticle);
AiRouter.post('/generate-blog-titles',auth,GenerateBlogTitles);
AiRouter.post('/review-resume',auth,ReviewResume);
AiRouter.get('/generate-image', auth, GenerateImage);
AiRouter.get('/remove-object', auth, RemoveObject);



export default AiRouter;

