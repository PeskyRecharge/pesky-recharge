import { resolve } from "node:path";
import { defineConfig } from "vite";

const publicEntries = [
  "index.html",
  "dashboard.html",
  "login.html",
  "create-account.html",
  "deposit.html",
  "purchase.html",
  "airtime.html",
  "data.html",
  "electricity.html",
  "referral.html",
  "purchase-report.html",
  "notification-center.html",
  "user-transaction.html",
  "user-deposit.html",
  "live-chat.html",
  "profile.html",
  "about.html",
  "contact.html",
  "faq.html",
  "help.html",
  "disclaimer.html",
  "privacy.html",
  "refund.html",
  "terms.html",
];

export default defineConfig({
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        publicEntries.map((page) => [page.replace(".html", ""), resolve(page)]),
      ),
    },
  },
});
