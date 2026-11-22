import { createRoot } from "react-dom/client";
import { Cmd, Out, Slip } from "./components/Slip";
import "./index.css";

function Card() {
  return (
    <div id="card" className="relative h-[630px] w-[1200px] overflow-hidden bg-pine text-white">
      <div className="wordmark absolute left-[64px] top-[52px] text-[64px]">bx</div>
      <h1 className="display absolute bottom-[64px] left-[64px] w-[640px] text-[84px]">
        The browser tool that answers in lines, not pages
      </h1>
      <div className="absolute right-[64px] top-[150px] w-[400px] [&_.slip]:px-7 [&_.slip]:pt-6 [&_.slip]:text-[20px]">
        <Slip>
          <Cmd>bx click "Add task"</Cmd>
          <Out lines={['✓ clicked "Add task"', "dom +3 −0", 'focus button "Add task"']} />
          <div className="total">
            <span>1 call</span>
            <span>14 tokens</span>
          </div>
        </Slip>
      </div>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(<Card />);
