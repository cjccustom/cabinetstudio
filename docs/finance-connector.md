# Connecting the read-only financial reports connector to Claude and ChatGPT

The connector lets an AI read your QuickBooks reports. It can't make invoices, record payments or change anything in QuickBooks; that's enforced in the portal's code, not just described. Each AI gets its own private address, which you can revoke on its own at any time.

## 1. Make an address for each AI

1. Open **https://cjc-portal.cody-ac4.workers.dev/fin** in a browser.
2. Paste your **SHOP_KEY**. In **Which AI**, type `Claude`, then press **Make an address**.
3. Copy the address shown, `https://cjc-portal.cody-ac4.workers.dev/fin/…`, straight into your password manager as "Finance connector, Claude". **It's shown only once**, and anyone holding it can read your reports.
4. Go back to `/fin` and repeat with `ChatGPT`, saving that one as "Finance connector, ChatGPT".

## 2. Claude (claude.ai and the Claude apps)

1. On claude.ai, open **Settings → Connectors** (newer layouts call it **Customize → Connectors**).
2. Choose **Add custom connector**. Some versions show **Add**, then **Custom**, then **Web**.
3. Fill in:
   - **Name:** `CJC Financial Reports`
   - **Remote MCP server URL:** the Claude address from step 1.
   - **Authentication / Advanced settings:** leave empty. There's no OAuth and no header, because the address itself is the key.
4. Press **Add**. The connector should list 12 tools, all read-only: `fin_overview`, `profit_and_loss`, `balance_sheet`, `cash_flow`, `expense_transactions`, `vendor_bills`, `accounts_receivable`, `accounts_payable`, `chart_of_accounts`, `sales_by_customer`, `monthly_baseline`, `financial_trends`.
5. In a new chat, turn the connector on (the tools menu under the message box) and try: *"Using CJC Financial Reports, show my profit and loss by month for the last 12 months."*

If your claude.ai account belongs to a Team or Enterprise organization, only an Owner can add organization connectors, under **Organization settings → Connectors**. If the option is greyed out, an admin has turned custom connectors off. Free plans allow one custom connector.

## 3. ChatGPT

1. In ChatGPT, open **Settings → Apps** (older layouts call it **Apps & Connectors**) → **Advanced settings**, and turn on **Developer mode**.
   - On a **Business** workspace, an admin first allows it under **Workspace settings → Permissions & roles → Connected data**.
   - On **Plus or Pro**, developer mode allows read-only connectors, which is all this one does.
2. Back in **Settings → Apps**, choose **Create** (it may say **Add custom app** or **Create connector**). Fill in:
   - **Name:** `CJC Financial Reports`
   - **Description:** `Read-only QuickBooks reports for CJC Custom Carpentry.`
   - **MCP server URL:** the ChatGPT address from step 1.
   - **Authentication:** **No authentication**.
   - Tick the box acknowledging it's a custom server, then press **Create**.
3. In a new chat, choose **+ → Developer mode** (or More → the connector) and turn on CJC Financial Reports. Try: *"Use CJC Financial Reports to compare this year's revenue and gross margin with last year's."*
4. ChatGPT may ask you to confirm each tool call the first time. Every tool is marked read-only, so these can be allowed.

## 4. Check, revoke, replace

- **See which addresses exist and when each was last used:** open `/fin`, paste the SHOP_KEY, press **Show addresses**. The recent-use list shows the time, the address's name and the report, never the figures.
- **Revoke one:** press **Revoke** next to it. It stops working at once, and the other keeps working. Then remove the connector in that AI's settings and, if wanted, make a new address.
- **Revoke all** stops every address immediately.
- Each address is limited to 240 calls an hour.

## 5. What it reads, and what to expect

- **The books themselves.** It reads the QuickBooks company you connected for invoicing (`CJC Custom Carpentry LLC`), the live books rather than a sandbox. QuickBooks stays the system of record.
- **Customer names appear in some reports:** sales by customer, and receivables. Treat the AI conversation as you would the reports themselves.
- **Owner's pay:** distributions and draws come from equity accounts named "distribution" or "draw". Your W-2 wages come from the payroll expense account. For a monthly baseline in Cabinet Studio, ask the AI for `monthly_baseline`, save the answer as a `.json` file, and import it on the Business tab, or export the Profit and Loss by month from QuickBooks as CSV.
- **Not yet confirmed against your real books:** the open-bills filter, and the general-ledger options used to find distributions. If either looks wrong, the AI's answer will show it; tell me and I'll adjust.
