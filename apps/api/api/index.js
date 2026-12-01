// Vercel function: every request to the API project is routed here (vercel.json) and handled by
// the compiled NestJS app in serverless mode (src/serverless.ts).
module.exports = require('../dist/serverless').default;
