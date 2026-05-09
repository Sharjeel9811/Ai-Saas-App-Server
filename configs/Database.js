import { neon } from '@neondatabase/serverless';


const sql=neon(`${process.env.DATABASE_CONNECTION_STRING}`);

export default sql;
