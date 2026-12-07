# Step-by-Step Supabase Setup Guide (For Beginners)

This guide explains **every single step** to create your free Supabase project, set up the database tables, enable private administrator security, and connect it to your **SD Consulting Property Owner Dashboard Generator**.

---

## Step 1: Create a Free Supabase Account & Project
1. Go to **[https://supabase.com](https://supabase.com)** and click **Start your project**.
2. Sign in with GitHub or Email.
3. Click **New Project**:
   - **Organization**: Keep the default or name it `SD Consulting`.
   - **Project Name**: `sd-owner-dashboard`
   - **Database Password**: Choose a strong password and save it somewhere safe.
   - **Region**: Select **South Asia (Mumbai)** (`ap-south-1`) for the fastest response in India.
   - Click **Create new project** and wait ~1–2 minutes until the dashboard says **Project is ready**.

---

## Step 2: Create the 6 Database Tables, Grants, RLS Policies & Storage Buckets
1. In your Supabase project left sidebar, click **SQL Editor**.
2. Click **+ New query**.
3. Open the file `supabase/migrations/001_initial_schema.sql` from this project, select **all** text (`Ctrl+A`), copy it (`Ctrl+C`), and paste it into the Supabase SQL Editor.
4. Click **Run** (or press `Ctrl+Enter`).
   - You should see `Success. No rows returned`.
   - This automatically creates:
     - All 6 tables: **`customers`**, **`properties`**, **`dashboards`**, **`expenses`**, **`maintenance_requests`**, and **`rent_record`**.
     - Table grants and **Row Level Security (RLS)** policies for single-operator `anon, authenticated` access.
     - Two **private** Supabase Storage buckets: `property-documents` and `dashboard-reports`.

---

## Step 3: (Optional) Pre-Load Sample Data
If you want the sample data for **Ravi Kumar** and **Meena Reddy** (October & November 2026) pre-loaded:
- Either run `supabase/migrations/002_seed_sample_data.sql` in **SQL Editor → New Query**, **OR**
- Simply click the **"Load Sample Data (Ravi & Meena)"** button inside the app's **Overview** page once connected!

---

## Step 4: Connect Supabase to Your Website (`.env` file)
1. In the Supabase left sidebar, click **Project Settings** (the gear icon at the bottom) → **Data API** / **API Keys**.
2. Copy two values:
   - **Project URL** (`https://abcdefghijklmno.supabase.co` — without `/rest/v1/`)
   - **Publishable** or **`anon` `public`** key
3. Inside your project folder, create a file named `.env` (copy `.env.example`) with:

   ```env
   VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-PUBLIC-KEY
   ```

4. **Restart the app** (`Ctrl+C` in the terminal if running, then run `npm run dev`) so Vite loads your `.env` values.

---

## Step 5: Open the Dashboard Directly (No Login Needed)
1. Open `http://localhost:5173`.
2. Because this is a private single-operator tool, the app opens directly into **Overview** connected to Supabase PostgreSQL — no login screen required.
3. *(Security note: keep `.env` private on your machine and do not host this app publicly without re-enabling authentication.)*

---

## Step 7: (Optional) Enable Email Reminder Alerts
If you want the **Email Reminder** button on the Overview page to send emails via [Resend](https://resend.com):
1. Install Supabase CLI (`npm i -g supabase`) and log in (`supabase login`).
2. Link your project: `supabase link --project-ref YOUR-PROJECT-REF`
3. Set your Resend API key secret:
   `supabase secrets set RESEND_API_KEY=re_your_key ADMIN_ALERT_EMAIL=you@yourdomain.com`
4. Deploy the Edge Function included in this project:
   `supabase functions deploy send-admin-reminder`
