/* eslint-disable @typescript-eslint/no-require-imports */
const {archive}=require("../src/lib/archive.ts");
const previous=require("./legacy.js").handler;
exports.handler=async event=>{
 if(event.rawPath!=="/projects") return previous(event);
 const reply=(statusCode,value)=>({statusCode,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(value)});
 const claims=event.requestContext?.authorizer?.jwt?.claims;
 if(!claims?.sub || claims.token_use!=="access" || event.requestContext.http?.method!=="POST")return reply(403,{error:"Forbidden"});
 try{
 const body=JSON.parse(event.body);
 if(body.action==="save"){
 const s=JSON.parse(body.content);
 if(s.version!==1||s.name!==body.name||!Array.isArray(s.papers)||!Array.isArray(s.runs))throw Error();
 }
 return reply(200,await archive(claims.sub,"SarisaGPT_ChatHistory",body.action,body));
 }catch{return reply(400,{error:"Archive request failed"})}
};
