// Temporary local mock of the Supabase client.
// This lets the app run fully in the browser (using localStorage)
// so you can explore all screens without a real database.

type TableName = "profiles" | "skill_goals" | "learning_sessions" | "daily_tasks" | "weekly_plans";

type DBState = Record<TableName, any[]>;

const DB_STORAGE_KEY = "skillforge_mock_db_v1";
const AUTH_USERS_KEY = "skillforge_mock_users_v1";
const AUTH_SESSION_KEY = "skillforge_mock_session_v1";

function emptyDb(): DBState {
  return {
    profiles: [],
    skill_goals: [],
    learning_sessions: [],
    daily_tasks: [],
    weekly_plans: [],
  };
}

function loadDb(): DBState {
  if (typeof localStorage === "undefined") {
    return emptyDb();
  }
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw);
    return { ...emptyDb(), ...parsed };
  } catch {
    return emptyDb();
  }
}

function saveDb(db: DBState) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

function uuid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    try {
      return (crypto as any).randomUUID();
    } catch {
      // fall through
    }
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

type LocalUser = {
  id: string;
  email: string;
  password: string;
  full_name?: string;
};

function loadUsers(): LocalUser[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveUsers(users: LocalUser[]) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
}

type LocalSession = {
  user: { id: string; email: string; full_name?: string };
};

function loadSession(): LocalSession | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session: LocalSession | null) {
  if (typeof localStorage === "undefined") return;
  if (session) {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(AUTH_SESSION_KEY);
  }
}

class QueryBuilder {
  private table: TableName;
  private filters: ((row: any) => boolean)[] = [];
  private sortBy?: { column: string; ascending: boolean };
  private limitCount?: number;

  constructor(table: TableName) {
    this.table = table;
  }

  select(_columns: string = "*") {
    return this;
  }

  eq(column: string, value: any) {
    this.filters.push((row) => row?.[column] === value);
    return this;
  }

  gte(column: string, value: any) {
    this.filters.push((row) => row?.[column] >= value);
    return this;
  }

  lte(column: string, value: any) {
    this.filters.push((row) => row?.[column] <= value);
    return this;
  }

  order(column: string, opts?: { ascending?: boolean }) {
    this.sortBy = { column, ascending: opts?.ascending ?? true };
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  private run(): any[] {
    const db = loadDb();
    let rows = [...(db[this.table] ?? [])];

    if (this.filters.length) {
      rows = rows.filter((row) => this.filters.every((fn) => fn(row)));
    }

    if (this.sortBy) {
      const { column, ascending } = this.sortBy;
      rows.sort((a, b) => {
        const av = a?.[column];
        const bv = b?.[column];
        if (av === bv) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
      });
    }

    if (typeof this.limitCount === "number") {
      rows = rows.slice(0, this.limitCount);
    }

    return rows;
  }

  async single() {
    const rows = this.run();
    return { data: rows[0] ?? null, error: null as any };
  }

  async maybeSingle() {
    const rows = this.run();
    return { data: rows[0] ?? null, error: null as any };
  }

  async insert(values: any) {
    const db = loadDb();
    const arr = Array.isArray(values) ? values : [values];
    const now = new Date().toISOString();
    const rows = db[this.table] ?? [];

    const created = arr.map((item) => {
      const base: any = {
        id: item.id ?? uuid(),
        created_at: item.created_at ?? now,
        ...item,
      };
      if (this.table === "learning_sessions" && !base.logged_at) {
        base.logged_at = now;
      }
      return base;
    });

    db[this.table] = [...rows, ...created];
    saveDb(db);
    return { data: created.length === 1 ? created[0] : created, error: null as any };
  }

  async update(values: any) {
    const db = loadDb();
    const rows = db[this.table] ?? [];
    const matches: any[] = [];

    const updated = rows.map((row) => {
      if (this.filters.length && !this.filters.every((fn) => fn(row))) {
        return row;
      }
      const next = { ...row, ...values };
      matches.push(next);
      return next;
    });

    db[this.table] = updated;
    saveDb(db);
    return { data: matches, error: null as any };
  }

  async delete() {
    const db = loadDb();
    const rows = db[this.table] ?? [];
    const kept: any[] = [];
    const deleted: any[] = [];

    for (const row of rows) {
      if (this.filters.length && this.filters.every((fn) => fn(row))) {
        deleted.push(row);
      } else {
        kept.push(row);
      }
    }

    db[this.table] = kept;
    saveDb(db);
    return { data: deleted, error: null as any };
  }
}

async function invokeFunction(name: string, options: { body?: any } = {}) {
  if (name !== "ai-planner") {
    return { data: null, error: null as any };
  }

  const body = options.body ?? {};

  if (body.action === "breakdown") {
    const skills = [
      { title: "Fundamentals", description: "Core concepts and basics", priority: 1 },
      { title: "Practice", description: "Hands-on exercises and projects", priority: 2 },
      { title: "Advanced Topics", description: "Deeper concepts and optimization", priority: 3 },
    ];
    return { data: { skills }, error: null as any };
  }

  if (body.action === "weekly_plan") {
    const skills = body.skills ?? [];
    const today = new Date();
    const tasks: any[] = [];
    const totalHours = body.availableHours || 5;
    const days = 5;
    const perDayMinutes = Math.max(30, Math.round((totalHours * 60) / days));

    for (let i = 0; i < days; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      const dateStr = date.toISOString().split("T")[0];
      const skill = skills[i % (skills.length || 1)];
      tasks.push({
        date: dateStr,
        title: skill ? `Study: ${skill.title}` : "Study session",
        description: skill ? `Work towards ${skill.title}` : null,
        durationMinutes: perDayMinutes,
        skillGoalId: skill?.id ?? null,
      });
    }

    return {
      data: {
        summary: "Simple weekly plan based on your skills and hours.",
        totalHours: Math.round((perDayMinutes * days) / 60),
        tasks,
      },
      error: null as any,
    };
  }

  return { data: null, error: null as any };
}

// Always \"configured\" in this mock – no .env required.
export const supabaseConfigured = true;

export const supabase = {
  auth: {
    async signUp({ email, password, options }: any) {
      const users = loadUsers();
      if (users.find((u) => u.email === email)) {
        return { data: null, error: new Error("User already exists") };
      }
      const user: LocalUser = {
        id: uuid(),
        email,
        password,
        full_name: options?.data?.full_name,
      };
      const session: LocalSession = {
        user: { id: user.id, email: user.email, full_name: user.full_name },
      };
      users.push(user);
      saveUsers(users);
      saveSession(session);
      return { data: { user }, error: null };
    },
    async signInWithPassword({ email, password }: any) {
      const users = loadUsers();
      const user = users.find((u) => u.email === email && u.password === password) || null;
      if (!user) {
        return { data: null, error: new Error("Invalid email or password") };
      }
      const session: LocalSession = {
        user: { id: user.id, email: user.email, full_name: user.full_name },
      };
      saveSession(session);
      return { data: { user }, error: null };
    },
    async getSession() {
      const session = loadSession();
      return { data: { session }, error: null };
    },
    onAuthStateChange(callback: any) {
      const session = loadSession();
      callback("INITIAL_SESSION", session);
      return {
        data: {
          subscription: {
            unsubscribe() {
              // no-op
            },
          },
        },
        error: null,
      };
    },
    async signOut() {
      saveSession(null);
      return { error: null };
    },
  },
  from(table: TableName) {
    return new QueryBuilder(table);
  },
  functions: {
    invoke: invokeFunction,
  },
};
