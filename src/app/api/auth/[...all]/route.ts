import { auth } from "@/server/auth";
import { kickJobs } from "@/server/jobs/kick";

const handle = async (req: Request) => {
  const res = await auth().handler(req);
  if (req.method === "POST") kickJobs(); // sends verification and reset emails right away
  return res;
};
export { handle as GET, handle as POST };
