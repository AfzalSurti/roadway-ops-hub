import QuotationDashboard from "@/pages/quotation/Dashboard";

/** HOD sees the same quotations and work orders, but read-only. */
export default function HodQuotation() {
  return <QuotationDashboard readOnly />;
}
