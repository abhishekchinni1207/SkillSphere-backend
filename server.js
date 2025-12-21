import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import Stripe from "stripe";
import { supabase } from "./config/supabaseClient.js";

dotenv.config();

const app = express();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// ======================================================
// CORS
// ======================================================
app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  })
);

// ======================================================
// STRIPE WEBHOOK (RAW BODY — MUST BE FIRST)
// ======================================================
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

    // ======================================================
    // IDEMPOTENCY (Stripe event table)
    // ======================================================
    const eventId = event.id;

    const { data: existingEvent } = await supabase
      .from("stripe_events")
      .select("id")
      .eq("id", eventId)
      .maybeSingle();

    if (existingEvent) {
      console.log("⚠️ Duplicate webhook ignored:", eventId);
      return res.json({ received: true });
    }

    await supabase.from("stripe_events").insert([{ id: eventId }]);

    // ======================================================
    // HANDLE PAYMENT COMPLETION
    // ======================================================
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;

      console.log("✅ Stripe payment completed:", session.id);

      await supabase
        .from("enrollments")
        .update({ status: "paid" })
        .eq("payment_id", session.id);
    }

    res.json({ received: true });
  }
);

// ======================================================
// JSON PARSER (AFTER WEBHOOK)
// ======================================================
app.use(express.json());

// ======================================================
// HEALTH CHECK
// ======================================================
app.get("/", (_req, res) => {
  res.send("🚀 SkillSphere API running (Stripe TEST MODE)");
});

// ======================================================
// AUTH
// ======================================================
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

// ======================================================
// COURSES
// ======================================================
app.get("/courses", async (_req, res) => {
  const { data } = await supabase.from("courses").select("*").order("id");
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

// ======================================================
// STRIPE CHECKOUT (TEST MODE)
// ======================================================
app.post("/stripe/create-checkout-session", async (req, res) => {
  const { courseId, amount, userId } = req.body;

  if (!courseId || !amount || !userId)
    return res.status(400).json({ error: "Missing fields" });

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
          unit_amount: Math.round(amount * 100),
          product_data: { name: course.title },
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
      payment_provider: "stripe",
      payment_id: session.id,
      amount,
      status: "pending",
    },
  ]);

  res.json({ url: session.url });
});

// ======================================================
// MY COURSES
// ======================================================
app.get("/my-courses/:userId", async (req, res) => {
  const { data } = await supabase
    .from("enrollments")
    .select("courses(*)")
    .eq("user_id", req.params.userId)
    .eq("status", "paid");

  res.json(data.map((d) => d.courses));
});

// ======================================================
// LESSONS & PROGRESS
// ======================================================
app.get("/lessons/:courseId", async (req, res) => {
  try {
    const { courseId } = req.params;

    const { data, error } = await supabase
      .from("lessons")
      .select("*")
      .eq("course_id", courseId);

    if (error) {
      console.error("❌ Supabase lessons error:", error.message);
      return res.status(500).json({ error: error.message });
    }

    res.json(data || []);
  } catch (err) {
    console.error("❌ Lessons API crash:", err);
    res.status(500).json({ error: "Failed to load lessons" });
  }
});

app.get("/progress/:userId/:courseId", async (req, res) => {
  const { data } = await supabase
    .from("progress")
    .select("*")
    .eq("user_id", req.params.userId)
    .eq("course_id", req.params.courseId)
    .maybeSingle();

  res.json(data || { completed_percent: 0 });
});

app.post("/progress/update", async (req, res) => {
  const { userId, courseId, percent } = req.body;

  const { data } = await supabase
    .from("progress")
    .upsert([
      {
        user_id: userId,
        course_id: courseId,
        completed_percent: percent,
        updated_at: new Date(),
      },
    ])
    .select();

  res.json(data[0]);
});

// ======================================================
// QUIZ
// ======================================================
app.get("/quiz/:courseId", async (req, res) => {
  const { data } = await supabase
    .from("quizzes")
    .select("*")
    .eq("course_id", req.params.courseId);

  res.json(data);
});

app.post("/quiz/submit", async (req, res) => {
  const { answers, courseId } = req.body;

  const { data: questions } = await supabase
    .from("quizzes")
    .select("*")
    .eq("course_id", courseId);

  let correct = 0;
  questions.forEach((q, i) => {
    if (answers[i] === q.correct_answer) correct++;
  });

  res.json({ score: Math.round((correct / questions.length) * 100) });
});

// ======================================================
// CERTIFICATES
// ======================================================
app.post("/certificate/issue", async (req, res) => {
  const { userId, courseId, certificateUrl } = req.body;

  const { data } = await supabase
    .from("certificates")
    .insert([{ user_id: userId, course_id: courseId, certificate_url: certificateUrl }])
    .select();

  res.json(data[0]);
});

// ======================================================
// SERVER
// ======================================================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`✅ Backend running on port ${PORT}`)
);
