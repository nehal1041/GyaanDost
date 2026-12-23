import "./globals.css";
import BottomNav from "./Nav";

export const metadata = {
  title: "GyaanDost - Class 8-12 doubt solver",
  description: "Ask any school doubt in Gujarati, Hindi or English and get step-by-step help.",
};
export const viewport = { width: "device-width", initialScale: 1, themeColor: "#20278f" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <BottomNav />
      </body>
    </html>
  );
}
