import server from "../../server.ts";

export default (request: Request) => server.fetch(request);
export const config = { path: "/*", preferStatic: true };
