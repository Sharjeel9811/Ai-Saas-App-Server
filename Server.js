import { clerkMiddleware } from '@clerk/express';
import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import { auth } from './Middleware/Auth.js';
import AiRouter from './Routes/AIRoutes.js';

const app= express();
app.use(cors());
app.use(express.json());
app.use(clerkMiddleware());

app.use('/api/ai',AiRouter);


app.get('/',(req,res)=>{
  res.send("Server is running");
})
;

app.listen(3000,(req,res)=>{
  console.log("Server is running on port 3000");

})



