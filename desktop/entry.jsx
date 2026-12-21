import {createRoot} from "react-dom/client";
import App from "../app/page";
import {NoticeReaderHost} from "../components/NoticeReader";
createRoot(document.getElementById("root")).render(<><App/><NoticeReaderHost/></>);
