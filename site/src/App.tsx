import { Footer, Install, Limits } from "./components/Closing";
import { Ceiling, Delta, Turn } from "./components/Evidence";
import { Hero } from "./components/Hero";
import { How, More, Replay } from "./components/Product";

export function App() {
  return (
    <>
      <Hero />
      <main>
        <Turn />
        <Ceiling />
        <Delta />
        <Replay />
        <How />
        <More />
        <Limits />
        <Install />
      </main>
      <Footer />
    </>
  );
}
