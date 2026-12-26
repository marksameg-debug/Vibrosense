import "./style.css";
export const metadata = { title: "VibroSense · Machine Condition Monitoring" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
