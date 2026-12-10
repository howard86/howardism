import { getOpenQuestions } from "../../articles/service";

export const dynamic = "force-static";

export function GET() {
  return Response.json(getOpenQuestions());
}
