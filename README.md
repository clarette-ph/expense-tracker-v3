# AI-Powered Expense Tracker

A modern, intelligent financial tracking application built with React, Supabase, and the Google Gemini API. This application goes beyond simple logging by using artificial intelligence to parse natural language transactions and generate real-time financial health insights.

## ✨ Core Features

* **Natural Language Logging:** Type expenses naturally (e.g., "20k grab") and the Supabase Edge Function uses Gemini AI to automatically categorize, format, and log the transaction.
* **AI Financial Health Insights:** Generates personalized financial advice and end-of-month percentage forecasting based on your actual spending data (powered by `gemini-1.5-flash`).
* **Smart Caching:** Built-in local storage caching for AI reports (15-minute cooldown tied to transaction count) to optimize API usage and prevent rate-limiting (429 errors). 
* **Debt Tracking:** Dedicated system to monitor, edit, and settle ongoing debts.
* **Upcoming Payments:** Automatically tracks recurring subscriptions and future-dated transactions within a 14-day rolling window.
* **Full CRUD Functionality:** Seamlessly edit, update, or delete past transactions directly from the UI, with immediate syncing to the database.

## 🛠 Tech Stack

* **Frontend:** React, TypeScript, Vite, Tailwind CSS
* **Backend / Database:** Supabase (PostgreSQL)
* **Serverless Logic:** Supabase Edge Functions
* **AI Engine:** Google Gemini API (Google AI Studio)
* **Deployment:** Vercel

## 🚀 Getting Started

### Prerequisites
* Node.js installed locally
* A Supabase project account
* A Google AI Studio account (for the Gemini API key)

### Local Setup

1. **Clone the repository**
   ```bash
   git clone <your-repository-url>
   cd <your-repository-name>
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment Variables**
   Create a `.env` file in the root directory and add your keys:
   ```env
   VITE_SUPABASE_URL=your_supabase_project_url
   VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
   VITE_GEMINI_API_KEY=your_google_gemini_api_key
   ```

4. **Run the development server**
   ```bash
   npm run dev
   ```

## 🗄 Database Architecture

This project requires a `parsed_transactions` table in Supabase with the following minimum schema requirements and Row Level Security (RLS) policies configured for anonymous client access:

* `id` (uuid, primary key)
* `created_at` (timestamp)
* `date` (text/date)
* `amount` (numeric)
* `category_id` (text)
* `description` (text)
* `type` (text - e.g., 'expense', 'income', 'debt')

Ensure `INSERT`, `UPDATE`, and `DELETE` RLS policies are active on the Supabase dashboard so the frontend can properly manage records.

## ☁️ Deployment

This project is optimized for deployment on Vercel. 

**Important Deployment Note:** Because the frontend directly calls the Gemini API for the Financial Health reports, you must explicitly add `VITE_GEMINI_API_KEY` to your Vercel project's Environment Variables before deploying, or the AI features will fail to load in production. The Supabase Edge Functions require their own separate API key injection via the Supabase Vault.
