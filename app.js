(() => {
  let stripeRows = [];
  let bankRows = [];
  let lastReport = [];

  const stripeInput = document.getElementById("stripe-file");
  const bankInput = document.getElementById("bank-file");
  const stripeStatus = document.getElementById("stripe-status");
  const bankStatus = document.getElementById("bank-status");
  const summaryBar = document.getElementById("summary-bar");
  const resultsWrap = document.getElementById("results-table");
  const exportBtn = document.getElementById("export-btn");

  function parseCsv(text) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    return lines.slice(1).map((line) => {
      const vals = line.split(",").map((v) => v.trim());
      const obj = {};
      headers.forEach((h, i) => (obj[h] = vals[i] || ""));
      return obj;
    });
  }

  stripeInput.addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    stripeRows = parseCsv(await f.text());
    stripeStatus.textContent = `Loaded ${stripeRows.length} Stripe payouts`;
  });

  bankInput.addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    bankRows = parseCsv(await f.text());
    bankStatus.textContent = `Loaded ${bankRows.length} bank wires`;
  });

  document.getElementById("demo-btn").addEventListener("click", () => {
    stripeRows = [
      { id: "po_101", date: "2026-12-20", amount: "4250.00", currency: "USD" },
      { id: "po_102", date: "2026-12-22", amount: "1890.50", currency: "USD" },
      { id: "po_103", date: "2026-12-24", amount: "3100.00", currency: "USD" },
      { id: "po_104", date: "2026-12-26", amount: "950.00", currency: "USD" }
    ];
    bankRows = [
      { ref: "WIRE-881", date: "2026-12-21", amount: "4250.00", desc: "STRIPE PAYOUT" },
      { ref: "WIRE-882", date: "2026-12-23", amount: "1865.50", desc: "STRIPE PAYOUT (WIRE FEE)" },
      { ref: "WIRE-883", date: "2026-12-25", amount: "3100.00", desc: "STRIPE PAYOUT" }
    ];
    stripeStatus.textContent = "Loaded 4 sample Stripe payouts";
    bankStatus.textContent = "Loaded 3 sample bank wires";
    reconcile();
  });

  document.getElementById("reconcile-btn").addEventListener("click", reconcile);

  function reconcile() {
    if (!stripeRows.length) return;
    const usedBank = new Set();
    lastReport = stripeRows.map((s) => {
      const sAmt = parseFloat(s.amount || s.net || 0);
      let matchIdx = bankRows.findIndex((b, idx) => !usedBank.has(idx) && Math.abs(parseFloat(b.amount || 0) - sAmt) < 0.02);
      if (matchIdx >= 0) {
        usedBank.add(matchIdx);
        return { id: s.id || "-", date: s.date || "-", stripeAmt: sAmt, bankAmt: parseFloat(bankRows[matchIdx].amount), status: "MATCHED" };
      }
      // Check close match (wire/FX fee within $50)
      matchIdx = bankRows.findIndex((b, idx) => !usedBank.has(idx) && Math.abs(parseFloat(b.amount || 0) - sAmt) <= 50);
      if (matchIdx >= 0) {
        usedBank.add(matchIdx);
        return { id: s.id || "-", date: s.date || "-", stripeAmt: sAmt, bankAmt: parseFloat(bankRows[matchIdx].amount), status: "FEE_DIFF" };
      }
      return { id: s.id || "-", date: s.date || "-", stripeAmt: sAmt, bankAmt: 0, status: "UNMATCHED" };
    });

    const matched = lastReport.filter((r) => r.status === "MATCHED").length;
    const diffs = lastReport.filter((r) => r.status === "FEE_DIFF").length;
    const missing = lastReport.filter((r) => r.status === "UNMATCHED").length;

    summaryBar.innerHTML = `
      <div class="stat"><span class="v ok">${matched}</span><span class="l">Exact Matches</span></div>
      <div class="stat"><span class="v warn">${diffs}</span><span class="l">Fee / FX Diffs</span></div>
      <div class="stat"><span class="v bad">${missing}</span><span class="l">Unmatched Payouts</span></div>
    `;

    resultsWrap.innerHTML = `
      <table>
        <thead><tr><th>Payout ID</th><th>Date</th><th>Stripe Amt</th><th>Bank Amt</th><th>Delta</th><th>Status</th></tr></thead>
        <tbody>
          ${lastReport.map((r) => {
            const delta = (r.bankAmt - r.stripeAmt).toFixed(2);
            const cls = r.status === "MATCHED" ? "b-match" : r.status === "FEE_DIFF" ? "b-diff" : "b-miss";
            return `<tr>
              <td><code>${escapeHtml(r.id)}</code></td>
              <td>${escapeHtml(r.date)}</td>
              <td>$${r.stripeAmt.toFixed(2)}</td>
              <td>$${r.bankAmt.toFixed(2)}</td>
              <td>$${delta}</td>
              <td><span class="badge ${cls}">${r.status}</span></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;
    exportBtn.disabled = false;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function csvSafe(val) {
    let s = String(val ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  exportBtn.addEventListener("click", () => {
    const rows = lastReport.filter((r) => r.status !== "MATCHED");
    const csv = ["id,date,stripe_amt,bank_amt,status", ...rows.map((r) => [r.id, r.date, r.stripeAmt, r.bankAmt, r.status].map(csvSafe).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "unmatched-reconciliation.csv";
    a.click();
  });
})();
