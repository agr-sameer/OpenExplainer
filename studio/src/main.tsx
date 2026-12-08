import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { getTheme, setTheme } from "./themes";

setTheme(getTheme());
createRoot(document.getElementById("root")!).render(<App />);
