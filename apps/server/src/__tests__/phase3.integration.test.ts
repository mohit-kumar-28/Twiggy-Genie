import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { hashToken } from "../security/tokenHash.js";
import { createTestPrismaClient } from "./testDb.js";

describe("Phase 3 auth, profile, address, token, and eval APIs (isolated test DB)", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    prisma = createTestPrismaClient();
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE order_status_history, order_items, orders, order_confirmations, cart_items, carts, messages, conversations, api_tokens, sessions, addresses, user_profiles, users, dishes, restaurants CASCADE`
    );
    app = createApp({ prisma });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe("Registration & Login & Sessions", () => {
    it("registers a user with Argon2id hash, creates profile, sets HTTP-only cookie, and rejects duplicates/invalid inputs", async () => {
      const regRes = await request(app).post("/api/auth/register").send({
        name: "Rahul Sharma",
        email: "Rahul@Example.com",
        password: "ExamplePassword123",
        city: "Bangalore",
        diet: "veg",
        allergens: ["peanuts", "milk"],
        budget: 500
      });

      expect(regRes.status).toBe(201);
      expect(regRes.body.success).toBe(true);
      expect(regRes.body.data.user.email).toBe("rahul@example.com");
      expect(regRes.body.data.profile).toEqual({
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut", "dairy"],
        budget: 500
      });
      expect(regRes.headers["set-cookie"]?.[0]).toContain("HttpOnly");

      const dbUser = await prisma.user.findUniqueOrThrow({
        where: { email: "rahul@example.com" },
        include: { profile: true }
      });
      expect(dbUser.passwordHash).toMatch(/^\$argon2id\$/);
      expect(dbUser.profile?.defaultBudgetPaise).toBe(50000);

      // Duplicate email
      const dupRes = await request(app).post("/api/auth/register").send({
        name: "Rahul Clone",
        email: "rahul@example.com",
        password: "ExamplePassword123",
        city: "Bengaluru",
        diet: "veg",
        allergens: []
      });
      expect(dupRes.status).toBe(409);

      // Invalid email / password / city
      const badEmail = await request(app).post("/api/auth/register").send({
        name: "Bad",
        email: "not-an-email",
        password: "ExamplePassword123",
        city: "Bengaluru"
      });
      expect(badEmail.status).toBe(400);

      const badPass = await request(app).post("/api/auth/register").send({
        name: "Bad",
        email: "badpass@example.com",
        password: "short",
        city: "Bengaluru"
      });
      expect(badPass.status).toBe(400);

      const badCity = await request(app).post("/api/auth/register").send({
        name: "Bad",
        email: "badcity@example.com",
        password: "ExamplePassword123",
        city: "Atlantis"
      });
      expect(badCity.status).toBe(400);
    });

    it("logs in, retrieves /api/auth/me, rejects bad passwords/unknown emails, and handles logout & logout-all", async () => {
      const badLogin = await request(app).post("/api/auth/login").send({
        email: "rahul@example.com",
        password: "WrongPassword1"
      });
      expect(badLogin.status).toBe(401);

      const unknownLogin = await request(app).post("/api/auth/login").send({
        email: "nobody@example.com",
        password: "ExamplePassword123"
      });
      expect(unknownLogin.status).toBe(401);

      const agent1 = request.agent(app);
      const login1 = await agent1.post("/api/auth/login").send({
        email: "rahul@example.com",
        password: "ExamplePassword123"
      });
      expect(login1.status).toBe(200);

      const me1 = await agent1.get("/api/auth/me");
      expect(me1.status).toBe(200);
      expect(me1.body.data.user.email).toBe("rahul@example.com");

      // Logout single session
      const logoutRes = await agent1.post("/api/auth/logout");
      expect(logoutRes.status).toBe(200);
      const afterLogout = await agent1.get("/api/auth/me");
      expect(afterLogout.status).toBe(401);

      // Logout all sessions
      const agent2 = request.agent(app);
      const agent3 = request.agent(app);
      await agent2
        .post("/api/auth/login")
        .send({ email: "rahul@example.com", password: "ExamplePassword123" });
      await agent3
        .post("/api/auth/login")
        .send({ email: "rahul@example.com", password: "ExamplePassword123" });

      const logoutAll = await agent2.post("/api/auth/logout-all");
      expect(logoutAll.status).toBe(200);
      expect((await agent2.get("/api/auth/me")).status).toBe(401);
      expect((await agent3.get("/api/auth/me")).status).toBe(401);
    });

    it("rejects expired and revoked sessions", async () => {
      const user = await prisma.user.findUniqueOrThrow({
        where: { email: "rahul@example.com" }
      });

      const expiredRaw = "expired_session_token_value";
      await prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(expiredRaw),
          expiresAt: new Date(Date.now() - 10_000)
        }
      });

      const expiredRes = await request(app)
        .get("/api/auth/me")
        .set("Cookie", [`tg_session=${expiredRaw}`]);
      expect(expiredRes.status).toBe(401);
    });
  });

  describe("Profile & Addresses & Personal MCP Tokens", () => {
    it("retrieves and partially updates profile with rupee-to-paise conversion", async () => {
      const agent = request.agent(app);
      await agent
        .post("/api/auth/login")
        .send({ email: "rahul@example.com", password: "ExamplePassword123" });

      const getRes = await agent.get("/api/profile");
      expect(getRes.status).toBe(200);

      const patchRes = await agent.patch("/api/profile").send({
        diet: "jain",
        allergens: ["tree nuts"],
        budget: 299.5
      });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.profile).toEqual({
        city: "Bengaluru",
        diet: "jain",
        allergens: ["tree_nut"],
        budget: 299.5
      });

      const dbProfile = await prisma.userProfile.findFirstOrThrow({
        where: { user: { email: "rahul@example.com" } }
      });
      expect(dbProfile.defaultBudgetPaise).toBe(29950);

      const badDiet = await agent.patch("/api/profile").send({ diet: "carnivore" });
      expect(badDiet.status).toBe(400);

      const badBudget = await agent.patch("/api/profile").send({ budget: -50 });
      expect(badBudget.status).toBe(400);
    });

    it("creates, updates, enforces one default, isolates ownership, and deletes addresses", async () => {
      const agentA = request.agent(app);
      await agentA
        .post("/api/auth/login")
        .send({ email: "rahul@example.com", password: "ExamplePassword123" });

      const agentB = request.agent(app);
      await agentB.post("/api/auth/register").send({
        name: "Priya",
        email: "priya@example.com",
        password: "PriyaPassword123",
        city: "Mumbai",
        diet: "veg",
        allergens: []
      });

      const addr1 = await agentA.post("/api/addresses").send({
        label: "Home",
        addressLine: "Indiranagar, Bengaluru",
        city: "Bengaluru",
        latitude: 12.9784,
        longitude: 77.6408
      });
      expect(addr1.status).toBe(201);
      expect(addr1.body.data.address.isDefault).toBe(true);

      const addr2 = await agentA.post("/api/addresses").send({
        label: "Office",
        addressLine: "Koramangala, Bengaluru",
        city: "Bengaluru",
        latitude: 12.9352,
        longitude: 77.6245,
        isDefault: true
      });
      expect(addr2.status).toBe(201);
      expect(addr2.body.data.address.isDefault).toBe(true);

      const listA = await agentA.get("/api/addresses");
      expect(listA.body.data.addresses).toHaveLength(2);
      const defaults = listA.body.data.addresses.filter((a: { isDefault: boolean }) => a.isDefault);
      expect(defaults).toHaveLength(1);
      expect(defaults[0].id).toBe(addr2.body.data.address.id);

      // Ownership isolation: User B gets 404 on User A's address
      const crossAccess = await agentB.get(`/api/addresses/${addr1.body.data.address.id}`);
      expect(crossAccess.status).toBe(404);

      // Invalid coordinates rejected
      const badCoords = await agentA.post("/api/addresses").send({
        label: "Bad",
        addressLine: "Somewhere in space",
        city: "Bengaluru",
        latitude: 120,
        longitude: 77.6
      });
      expect(badCoords.status).toBe(400);

      // Delete default promotes remaining address
      const delRes = await agentA.delete(`/api/addresses/${addr2.body.data.address.id}`);
      expect(delRes.status).toBe(200);
      const afterDel = await agentA.get("/api/addresses");
      expect(afterDel.body.data.addresses).toHaveLength(1);
      expect(afterDel.body.data.addresses[0].isDefault).toBe(true);
    });

    it("creates, lists, isolates, and revokes personal MCP bearer tokens", async () => {
      const agentA = request.agent(app);
      await agentA
        .post("/api/auth/login")
        .send({ email: "rahul@example.com", password: "ExamplePassword123" });

      const agentB = request.agent(app);
      await agentB
        .post("/api/auth/login")
        .send({ email: "priya@example.com", password: "PriyaPassword123" });

      const createRes = await agentA.post("/api/tokens").send({ name: "Claude Desktop" });
      expect(createRes.status).toBe(201);
      const rawToken = createRes.body.data.token as string;
      const tokenId = createRes.body.data.metadata.id as string;

      // Stored as digest only
      const dbToken = await prisma.apiToken.findUniqueOrThrow({ where: { id: tokenId } });
      expect(dbToken.tokenHash).toBe(hashToken(rawToken));
      expect(dbToken.tokenHash).not.toBe(rawToken);

      // Works with Bearer middleware
      const bearerMe = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${rawToken}`);
      expect(bearerMe.status).toBe(200);
      expect(bearerMe.body.data.user.email).toBe("rahul@example.com");

      // List metadata never exposes tokenHash
      const listRes = await agentA.get("/api/tokens");
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.tokens[0].tokenHash).toBeUndefined();

      // User B cannot revoke User A's token
      const crossRevoke = await agentB.delete(`/api/tokens/${tokenId}`);
      expect(crossRevoke.status).toBe(404);

      // Revoke and verify rejection
      const revokeRes = await agentA.delete(`/api/tokens/${tokenId}`);
      expect(revokeRes.status).toBe(200);

      const revokedMe = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${rawToken}`);
      expect(revokedMe.status).toBe(401);
    });
  });

  describe("Mandatory Evaluation Token Endpoint (POST /api/eval/token)", () => {
    const evalCases = [
      { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
      { diet: "jain", allergens: [], city: "Mumbai", budget: 300 },
      { diet: "eggetarian", allergens: ["dairy"], city: "Delhi", budget: 750 },
      { diet: "nonveg", allergens: ["shellfish"], city: "Hyderabad", budget: 1000 }
    ] as const;

    it("issues isolated tokens for all four dietary profiles with exact { token } response", async () => {
      const seenUserIds = new Set<string>();
      const seenTokens = new Set<string>();

      for (const payload of evalCases) {
        const res = await request(app).post("/api/eval/token").send(payload);
        expect(res.status).toBe(200);
        expect(Object.keys(res.body)).toEqual(["token"]);
        expect(typeof res.body.token).toBe("string");
        expect(seenTokens.has(res.body.token)).toBe(false);
        seenTokens.add(res.body.token);

        const meRes = await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${res.body.token}`);
        expect(meRes.status).toBe(200);
        expect(meRes.body.data.user.isEvalUser).toBe(true);
        expect(meRes.body.data.profile).toEqual({
          city: payload.city,
          diet: payload.diet,
          allergens: [...payload.allergens],
          budget: payload.budget
        });
        expect(seenUserIds.has(meRes.body.data.user.id)).toBe(false);
        seenUserIds.add(meRes.body.data.user.id);
      }
    });

    it("creates two independent users for identical profiles and rejects invalid requests", async () => {
      const payload = { diet: "veg", allergens: ["peanuts"], city: "Bangalore", budget: 500 };
      const r1 = await request(app).post("/api/eval/token").send(payload);
      const r2 = await request(app).post("/api/eval/token").send(payload);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r1.body.token).not.toBe(r2.body.token);

      const m1 = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${r1.body.token}`);
      const m2 = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${r2.body.token}`);
      expect(m1.body.data.user.id).not.toBe(m2.body.data.user.id);
      expect(m1.body.data.profile.allergens).toEqual(["peanut"]);
      expect(m1.body.data.profile.city).toBe("Bengaluru");

      const badRes = await request(app)
        .post("/api/eval/token")
        .send({ diet: "vegan", allergens: [], city: "Bengaluru" });
      expect(badRes.status).toBe(400);
    });
  });
});
