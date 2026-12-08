import { app } from "@azure/functions";
import { createClosingAdvisory } from "../create-closing-advisory.js";

app.http("closingAdvisory", {
  methods: ["GET"],
  authLevel: "function",
  handler: async (_request, context) => {
    const email = await createClosingAdvisory();
    context.log(email.subject);
    return { headers: { "Cache-Control": "no-store" }, jsonBody: email };
  },
});
