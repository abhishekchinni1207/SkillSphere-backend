import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import Stripe from "stripe";
import crypto from "crypto";
import { supabase } from "./config/supabaseClient.js";

dotenv.config();

const app = express();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// ==============================
// CORS
// ==============================
app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  })
);

// ==============================
// Stripe Webhook (RAW BODY)
// ==============================
app.post(
  "/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const sig = req.headers["stripe-signature"];
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("❌ Webhook verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    // ==============================
    // Idempotency Check
    // ==============================
    const eventId = event.id;
    const { data: existing } = await supabase
      .from("stripe_events")
      .select("id")
      .eq("id", eventId)
      .maybeSingle();

    if (existing) {
      console.log("⚠️ Duplicate webhook ignored:", eventId);
      return res.json({ received: true });
    }

    await supabase.from("stripe_events").insert([{ id: eventId }]);

    // ==============================
    // Handle Event
    // ==============================
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const { userId, courseId } = session.metadata;

      console.log("✅ Payment completed:", session.id);

      await supabase
        .from("enrollments")
        .update({ status: "paid" })
        .eq("payment_id", session.id);

      // OPTIONAL: Email stub (safe for test mode)
      console.log(
        `📧 Email sent to user ${userId} for course ${courseId}`
      );
    }

    res.json({ received: true });
  }
);

// ==============================
// JSON Parser (AFTER webhook)
// ==============================
app.use(express.json());

// ==============================
// Health Check
// ==============================
app.get("/", (_, res) => {
  res.send("🚀 SkillSphere API running (Stripe TEST MODE)");
});

// ==============================
// AUTH
// ==============================
app.post("/auth/signup", async (req, res) => {
  const { email, password, name } = req.body;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  });

  if (error) return res.status(400).json({ error: error.message });

  await supabase.from("profiles").insert([
    { id: data.user.id, name, email },
  ]);

  res.json({ user: data.user });
});

app.post("/auth/login", async (req, res) => {
  const { email, password } = req.body;

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) return res.status(400).json({ error: error.message });

  res.json({ user: data.user, session: data.session });
});

// ==============================
// COURSES
// ==============================
app.get("/courses", async (_, res) => {
  const { data } = await supabase.from("courses").select("*");
  res.json(data);
});

app.get("/courses/:id", async (req, res) => {
  const { data } = await supabase
    .from("courses")
    .select("*")
    .eq("id", req.params.id)
    .maybeSingle();

  res.json(data);
});

// ==============================
// STRIPE CHECKOUT (TEST MODE)
// ==============================
app.post("/stripe/create-checkout-session", async (req, res) => {
  const { courseId, amount, userId } = req.body;

  const { data: course } = await supabase
    .from("courses")
    .select("*")
    .eq("id", courseId)
    .maybeSingle();

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "inr",
          unit_amount: amount * 100,
          product_data: {
            name: course.title,
          },
        },
        quantity: 1,
      },
    ],
    success_url: `${process.env.FRONTEND_URL}/payment-success`,
    cancel_url: `${process.env.FRONTEND_URL}/payment-cancel`,
    metadata: { userId, courseId },
  });

  await supabase.from("enrollments").insert([
    {
      user_id: userId,
      course_id: courseId,
      payment_id: session.id,
      payment_provider: "stripe",
      status: "pending",
      amount,
    },
  ]);

  res.json({ url: session.url });
});

// ==============================
// MY COURSES
// ==============================
app.get("/my-courses/:userId", async (req, res) => {
  const { data } = await supabase
    .from("enrollments")
    .select("courses(*)")
    .eq("user_id", req.params.userId)
    .eq("status", "paid");

  res.json(data.map((d) => d.courses));
});

// ==============================
// START SERVER
// ==============================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`✅ Backend running on port ${PORT}`)
);
