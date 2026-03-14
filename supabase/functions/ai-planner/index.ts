import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { action, careerGoal, availableHours, skills } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    let systemPrompt = "";
    let userPrompt = "";

    if (action === "breakdown") {
      systemPrompt = `You are a career skill planning AI. Given a career goal and available study hours per week, break it down into 4-6 concrete, actionable skill goals. Return a JSON object with a "skills" array. Each skill should have: title (string), description (string, 1-2 sentences), priority (number 1-5, 1=highest).`;
      userPrompt = `Career Goal: ${careerGoal}\nAvailable hours per week: ${availableHours}\n\nBreak this career goal into 4-6 specific skill areas I need to learn.`;
    } else if (action === "weekly_plan") {
      const today = new Date();
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay() + 1);

      const dates = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(startOfWeek);
        d.setDate(startOfWeek.getDate() + i);
        return d.toISOString().split("T")[0];
      });

      systemPrompt = `You are an AI study scheduler. Create a weekly study plan with specific daily tasks. Return a JSON object with:
- summary: string (1-2 sentence overview)
- totalHours: number
- tasks: array of objects with: title (string), description (string), date (YYYY-MM-DD from provided dates), durationMinutes (number, 15-60), skillGoalId (string or null, from provided skills)

Distribute tasks across the week, keeping sessions between 15-60 minutes. Match tasks to skill goals. Include rest days or lighter days on weekends.`;

      userPrompt = `Career Goal: ${careerGoal}
Available hours/week: ${availableHours}
Skills to work on: ${JSON.stringify(skills)}
Dates this week: ${JSON.stringify(dates)}

Create a detailed weekly study plan.`;
    } else {
      throw new Error("Unknown action: " + action);
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Usage limit reached. Please add credits." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI error:", response.status, t);
      throw new Error("AI gateway error");
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";

    // Parse JSON from response
    let parsed;
    try {
      // Try to extract JSON from markdown code blocks
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[1].trim());
      } else {
        parsed = JSON.parse(content);
      }
    } catch {
      console.error("Failed to parse AI response:", content);
      // Fallback
      if (action === "breakdown") {
        parsed = {
          skills: [
            { title: "Core Fundamentals", description: "Build foundational knowledge", priority: 1 },
            { title: "Practical Application", description: "Apply concepts through projects", priority: 2 },
            { title: "Advanced Topics", description: "Explore advanced concepts", priority: 3 },
          ],
        };
      } else {
        parsed = { summary: "Weekly study plan", totalHours: availableHours, tasks: [] };
      }
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("ai-planner error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
