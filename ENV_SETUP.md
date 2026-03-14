## Environment setup (required)

This app uses Supabase. Vite loads environment variables from **`.env`** files in the project root (next to `package.json`).

### 1) Create a `.env` file

Create a file named **`.env`** in the project root with:

```dotenv
VITE_SUPABASE_URL=YOUR_SUPABASE_URL
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

You can find these values in Supabase: **Project Settings → API**.

### 2) Restart the dev server

```sh
npm run dev
```


