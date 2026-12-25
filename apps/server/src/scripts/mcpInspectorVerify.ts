import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
import dotenv from "dotenv";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  const clockNow = new Date("2026-12-25T07:30:00.000Z"); // 13:00 IST
  const app = createApp({ prisma, clock: () => clockNow });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;

  let userId = "";
  try {
    const { token } = await issueEvalToken(prisma, {
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 1000
    });
    const tokRec = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(token) },
      select: { userId: true }
    });
    userId = tokRec.userId;

    const inspectorBin = path.resolve(
      __dirname,
      "../../../../node_modules/@modelcontextprotocol/inspector/clients/launcher/build/index.js"
    );

    const runInspector = async (args: string[]) => {
      const { stdout } = await execFileAsync(
        process.execPath,
        [
          inspectorBin,
          "--cli",
          "--transport",
          "http",
          "--server-url",
          mcpUrl,
          "--header",
          `Authorization: Bearer ${token}`,
          ...args
        ],
        { encoding: "utf8" }
      );
      return JSON.parse(stdout);
    };

    const toolsList = await runInspector(["--method", "tools/list"]);
    console.log(`tools/list count=${toolsList.tools.length}`);

    const sr = await runInspector([
      "--method", "tools/call", "--tool-name", "search_restaurants",
      "--tool-arg", "open_only=true", "--tool-arg", "limit=2"
    ]);
    const restId = sr.structuredContent.restaurants[0].restaurant_id as string;
    const dishId = sr.structuredContent.restaurants[0].matching_dishes[0].dish_id as string;
    console.log(`search_restaurants: restId=${restId}, dishId=${dishId}`);

    const gm = await runInspector([
      "--method", "tools/call", "--tool-name", "get_menu",
      "--tool-arg", `restaurant_id=${restId}`
    ]);
    console.log(`get_menu: dishes=${gm.structuredContent.dishes.length}`);

    const vc = await runInspector(["--method", "tools/call", "--tool-name", "view_cart"]);
    console.log(`view_cart: item_count=${vc.structuredContent.cart.item_count}`);

    const ac = await runInspector([
      "--method", "tools/call", "--tool-name", "add_to_cart",
      "--tool-arg", "operation=add", "--tool-arg", `dish_id=${dishId}`, "--tool-arg", "quantity=1"
    ]);
    console.log(`add_to_cart: item_count=${ac.structuredContent.cart.item_count}`);

    const pv = await runInspector(["--method", "tools/call", "--tool-name", "preview_order"]);
    const cid = pv.structuredContent.confirmation_id as string;
    console.log(`preview_order: total_paise=${pv.structuredContent.pricing.total_amount_paise}`);

    const po = await runInspector([
      "--method", "tools/call", "--tool-name", "place_order",
      "--tool-arg", `confirmation_id=${cid}`
    ]);
    const oid = po.structuredContent.order_id as string;
    console.log(`place_order: order_id=${oid}, status=${po.structuredContent.status}`);

    const tr = await runInspector([
      "--method", "tools/call", "--tool-name", "track_order",
      "--tool-arg", `order_id=${oid}`
    ]);
    console.log(`track_order: status=${tr.structuredContent.status}`);

    const co = await runInspector([
      "--method", "tools/call", "--tool-name", "cancel_order",
      "--tool-arg", `order_id=${oid}`, "--tool-arg", "reason=InspectorVerification"
    ]);
    console.log(`cancel_order: status=${co.structuredContent.status}`);
  } finally {
    if (userId) {
      await prisma.order.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.orderConfirmation.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    }
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("mcpInspectorVerify failed:", err);
  process.exit(1);
});
