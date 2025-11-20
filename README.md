SkillSphere Backend

Full-Stack Online Learning Platform (API Server)

The SkillSphere Backend is built using Node.js, Express, Supabase, and Stripe to power a modern online learning platform similar to Udemy, Coursera, and Skillshare.

This backend handles:

* User authentication (Signup/Login)
* Courses, lessons & quizzes
* Student enrollments
* Stripe payments & webhook processing
* Course progress tracking
* Auto-generated certificates
* Admin-ready API structure

---

Project Structure

```
backend/
 ┣ config/
 ┃ ┗ supabaseClient.js
 ┣ server.js
 ┣ package.json
 ┣ .gitignore
 ┗ README.md
```

---

Tech Stack

| Layer      | Technologies Used     |
| ---------- | --------------------- |
| Runtime    | Node.js, Express      |
| Database   | Supabase (PostgreSQL) |
| Auth       | Supabase Auth         |
| Payments   | Stripe                |
| Deployment | Render                |
| API Format | REST JSON             |

---

Features

Authentication

* Signup with Supabase Auth
* Login with email & password
* Auto-create profile in `profiles` table

Courses & Lessons

* Fetch all courses
* Fetch course details
* Fetch lessons in proper order

Enrollment

* Create new enrollment during Stripe checkout
* Update status after webhook confirmation
* Fetch user-purchased courses

Stripe Checkout + Webhooks

* Secure payments
* Auto-detect payment success with webhook
* Update user enrollment to *paid*

Quizzes

* Course-wise quiz questions
* Quiz evaluation
* Returns score %

Progress Tracking

* Save user’s learning progress
* Supports upsert for smooth WIP updates

Certificates

* Auto-generate certificate entry
* Can fetch all certificates for a user

---

Setup & Installation

Clone the Backend Repo

```
git clone https://github.com/your-username/your-backend-repo.git
cd your-backend-repo
```

---

Install Dependencies

```
npm install
```

---

Environment Variables

Create an `.env` file:

```
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_KEY=your_supabase_service_role_key
STRIPE_SECRET_KEY=your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret
FRONTEND_URL=http://localhost:5173
PORT=5000
```

Make sure service_role key is used, not anon key.

---

Start Development Server

```
npm run dev
```

or

```
node server.js
```

---

Stripe Webhook (Required for Course Unlock)

Run this inside backend folder:

```
stripe listen --forward-to localhost:5000/stripe/webhook
```

This ensures Stripe can notify your backend when payment is successful.

---

API Endpoints

Auth

| Method | Endpoint       | Description   |
| ------ | -------------- | ------------- |
| POST   | `/auth/signup` | Register user |
| POST   | `/auth/login`  | Login user    |

---

Courses

| Method | Endpoint       | Description         |
| ------ | -------------- | ------------------- |
| GET    | `/courses`     | Fetch all courses   |
| GET    | `/courses/:id` | Fetch single course |

---

Lessons

| GET | `/lessons/:courseId` | Fetch lessons |

---

Enrollments

| GET | `/my-courses/:userId` | User purchased courses |
| GET | `/enrollments/:userId/:courseId` | Single enrollment |

---

Payments

| POST | `/stripe/create-checkout-session` | Start Stripe checkout |
| POST | `/stripe/webhook` | Stripe event handler |

---

Progress

| GET | `/progress/:userId/:courseId` | Fetch progress |
| POST | `/progress/update` | Save progress |

---

Quiz

| GET | `/quiz/:courseId` | Fetch quiz questions |
| POST | `/quiz/submit` | Submit quiz answers |

---

Certificates

| POST | `/certificate/issue` | Save certificate |
| GET | `/certificates/:userId` | Get user's certificates |

---

Deployment (Render)

1. Create new **Web Service** in Render
2. Link GitHub repo
3. Set environment variables
4. Start command:

```
node server.js
```

5. Add Stripe webhook** with deployed URL:

```
https://your-render-app.onrender.com/stripe/webhook
```

---

.gitignore Used

```
node_modules
.env
.DS_Store
npm-debug.log
dist
```

---

👨‍💻 Developer Notes

* Frontend must use localStorage `"user"` object
* Backend must always run before frontend
* Stripe Webhook must be running locally during testing
* Ensure Supabase table names match exactly


