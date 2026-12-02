import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// All application data is dynamic PostgreSQL data. No remote cache is provisioned.
export default defineCloudflareConfig({});
