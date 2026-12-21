export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, mcp-session-id",
        },
      });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const { id, method, params } = await request.json();
    if (id == null) return new Response(null, { status: 202 });

    const reply = (res) =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id, ...res }), {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });

    if (method === "initialize") {
      return reply({
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "cf-fetch-mcp", version: "1.3.0" },
        },
      });
    }

    if (method === "tools/list") {
      return reply({
        result: {
          tools: [
            {
              name: "fetch_url",
              description: "Fetches the webpage or text from the specified URL.",
              inputSchema: {
                type: "object",
                properties: {
                  url: { type: "string", description: "Target URL" },
                  max_length: { type: "number", description: "Max length (default: 30000)" },
                  start_index: { type: "number", description: "Start index (default: 0)" },
                },
                required: ["url"],
              },
            },
            {
              name: "fetch_github_file",
              description: "Retrieve files (such as README.md, llms.txt, etc.) from a GitHub repository.",
              inputSchema: {
                type: "object",
                properties: {
                  owner: { type: "string", description: "User or organization name" },
                  repo: { type: "string", description: "Repository name" },
                  path: { type: "string", description: "File path" },
                  branch: { type: "string", description: "Branch name (defaults to 'main' if omitted)" },
                  max_length: { type: "number", description: "Max length (default: 30000)" },
                  start_index: { type: "number", description: "Start index (default: 0)" },
                },
                required: ["owner", "repo", "path"],
              },
            },
            {
              name: "search_yahoo_realtime",
              description: "Search X (formerly Twitter) posts, images, and videos using Yahoo! Realtime Search API.",
              inputSchema: {
                type: "object",
                properties: {
                  query: { type: "string", description: "Search keywords (Supports OR, -exclude, ID:user, #tag, URL:domain, etc.)" },
                  popular: { type: "boolean", description: "Set to true to sort by popularity (default is chronological)" },
                  results: { type: "number", description: "Number of results to fetch (1-40, default: 20)" },
                  mtype: { type: "string", enum: ["image", "video"], description: "Filter by media type ('image' or 'video')" },
                  start: { type: "number", description: "Starting position for results (1-based index, max 10000)" },
                  oldest_tweet_id: { type: "string", description: "Cursor tweet ID for fetching older results" },
                  since: { type: "number", description: "Only fetch posts after this Unix timestamp (seconds)" },
                  until: { type: "number", description: "Only fetch posts before this Unix timestamp (seconds)" },
                  max_length: { type: "number", description: "Max length (default: 30000)" },
                  start_index: { type: "number", description: "Start index (default: 0)" },
                },
                required: ["query"],
              },
            },
            {
              name: "track_japanpost",
              description: "Retrieve delivery status by specifying a Japan Post tracking number. Only 'ja' and 'en' are supported for the locale.",
              inputSchema: {
                type: "object",
                properties: {
                  tracking_number: { 
                    type: "string", 
                    description: "Tracking number (e.g., LZ509998335TW)" 
                  },
                  locale: { 
                    type: "string", 
                    enum: ["ja", "en"], 
                    description: "Response language ('ja' or 'en'). Default is 'ja'." 
                  },
                },
                required: ["tracking_number"],
              },
            },
          ],
        },
      });
    }

    if (method === "tools/call") {
      const args = params?.arguments ?? {};
      const maxLen = args.max_length ?? 30000;
      const start = args.start_index ?? 0;

      // --- Japan Post Tracking Tool Processing ---
      if (params?.name === "track_japanpost") {
        const trackingNumber = String(args.tracking_number ?? "").trim();
        let locale = String(args.locale ?? "ja").toLowerCase();
        
        // Validate locale (reject anything other than ja/en)
        if (locale !== "ja" && locale !== "en") {
          return reply({
            error: { code: -32602, message: "Invalid locale. Only 'ja' and 'en' are supported." }
          });
        }

        if (!trackingNumber) {
          return reply({
            error: { code: -32602, message: "tracking_number is required." }
          });
        }

        try {
          const apiUrl = `https://trackings.post.japanpost.jp/services/srv/search/direct?locale=${locale}&reqCodeNo1=${encodeURIComponent(trackingNumber)}`;
          
          const res = await fetch(apiUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
              "Accept-Language": "ja,en-US;q=0.7,en;q=0.3",
              "Referer": "https://trackings.post.japanpost.jp/",
            },
          });

          if (!res.ok) {
            return reply({
              result: { content: [{ type: "text", text: `Japan Post Error: HTTP ${res.status}` }], isError: true },
            });
          }

          const html = await res.text();
          
          // Extract all <table> tags (use [\s\S]*? to handle newlines and nesting)
          const tables = html.match(/<table[\s\S]*?<\/table>/gi) || [];
          
          if (tables.length === 0) {
             return reply({
                result: { content: [{ type: "text", text: "Table data not found. The page structure may have changed or access may have been blocked." }], isError: true },
             });
          }

          // Combine extracted tables
          const output = tables.join("\n\n--- NEXT TABLE ---\n\n");
          
          const sliced = output.slice(start, start + maxLen);
          const info = output.length > start + maxLen 
            ? `\n\n--- [Omitted: Characters ${start} to ${start + sliced.length} out of ${output.length} total] ---` 
            : "";
            
          return reply({ result: { content: [{ type: "text", text: sliced + info }] } });

        } catch (e) {
          return reply({
            result: { content: [{ type: "text", text: `Tracking Error: ${e.message}` }], isError: true },
          });
        }
      }

      // --- Yahoo! Realtime Search Processing ---
      if (params?.name === "search_yahoo_realtime") {
        const searchParams = new URLSearchParams({
          p: String(args.query ?? ""),
          results: String(Math.min(Math.max(Number(args.results) || 20, 1), 40)),
        });
        if (args.popular) searchParams.set("md", "h");
        if (args.mtype === "image" || args.mtype === "video") searchParams.set("mtype", args.mtype);
        if (args.start != null) searchParams.set("start", String(args.start));
        if (args.oldest_tweet_id) searchParams.set("oldestTweetId", String(args.oldest_tweet_id));
        if (args.since != null) searchParams.set("since", String(args.since));
        if (args.until != null) searchParams.set("until", String(args.until));

        const targetUrl = `https://search.yahoo.co.jp/realtime/api/v1/pagination?${searchParams.toString()}`;
        try {
          const res = await fetch(targetUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
              Accept: "application/json, text/plain, */*",
              Referer: "https://search.yahoo.co.jp/realtime/search",
            },
          });
          const fullText = await res.text();
          if (!res.ok) {
            return reply({
              result: { content: [{ type: "text", text: `HTTP ${res.status}: ${fullText.slice(0, 500)}` }], isError: true },
            });
          }
          let output = fullText;
          try {
            const data = JSON.parse(fullText);
            const entries = (data?.timeline?.entry ?? []).map((e) => ({
              id: e.id,
              url: e.url,
              createdAt: e.createdAt,
              body: e.displayTextBody ?? e.displayText,
              name: e.name,
              screenName: e.screenName,
              likesCount: e.likesCount,
              rtCount: e.rtCount,
              media: (e.media ?? []).map((m) => ({
                type: m.type,
                url: m.item?.mediaUrl,
                duration: m.item?.duration,
              })),
            }));
            output = JSON.stringify({ count: entries.length, entries }, null, 2);
          } catch {
            // Fallback to raw text if JSON parsing fails
          }
          const sliced = output.slice(start, start + maxLen);
          const info =
            output.length > start + maxLen
              ? `\n\n--- [Omitted: Characters ${start} to ${start + sliced.length} out of ${output.length} total] ---`
              : "";
          return reply({ result: { content: [{ type: "text", text: sliced + info }] } });
        } catch (e) {
          return reply({
            result: { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true },
          });
        }
      }

      // --- General URL/GitHub File Fetching Processing ---
      let targetUrl = "";
      if (params?.name === "fetch_url") {
        targetUrl = args.url;
      } else if (params?.name === "fetch_github_file") {
        const cleanPath = String(args.path ?? "").replace(/^\/+/, "");
        const branch = args.branch || "main";
        targetUrl = "https://raw.githubusercontent.com/" + args.owner + "/" + args.repo + "/" + branch + "/" + cleanPath;
      } else {
        return reply({ error: { code: -32601, message: "Unknown tool" } });
      }

      try {
        const res = await fetch(targetUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; CF-Fetch-MCP/1.0)" },
        });
        const fullText = await res.text();
        if (!res.ok) {
          return reply({
            result: { content: [{ type: "text", text: `HTTP ${res.status}: ${fullText.slice(0, 500)}` }], isError: true },
          });
        }
        const sliced = fullText.slice(start, start + maxLen);
        const info =
          fullText.length > start + maxLen
            ? `\n\n--- [Omitted: Characters ${start} to ${start + sliced.length} out of ${fullText.length} total] ---`
            : "";
        return reply({ result: { content: [{ type: "text", text: sliced + info }] } });
      } catch (e) {
        return reply({
          result: { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true },
        });
      }
    }

    return reply({ error: { code: -32601, message: "Method not found" } });
  },
};
