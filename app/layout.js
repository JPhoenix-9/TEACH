import SearchNavigation from "./components/SearchNavigation";
import AuthReturn from "./components/AuthReturn";
import "./globals.css";
import ImageInteractionPolicy from "./components/ImageInteractionPolicy";
import PrintCopyright from "./components/PrintCopyright";

export const metadata = {
  metadataBase: new URL("https://teachforlove.com"),
  title: "TEACH",
  description: "Teaching Excellence and Christianity at Home",
  other: {pinterest: "nopin"},
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><SearchNavigation/><AuthReturn/><ImageInteractionPolicy />{children}<PrintCopyright /></body>
    </html>
  );
}
