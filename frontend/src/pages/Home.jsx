import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Message } from "../components/ui";

export default function Home() {
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchMenu() {
      try {
        setMenu(await api("/api/menu"));
      } catch (err) {
        setError(err.message);
      }
    }

    fetchMenu();
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-stone-900">Today's Mess Menu</h1>

      <Message error={error} />

      {menu.map((item) => (
        <div key={item.id} className="space-y-2 rounded-xl border border-stone-200 bg-white p-6">
          <p>Date: {item.meal_date}</p>
          <p>Breakfast: {item.breakfast}</p>
          <p>Lunch: {item.lunch}</p>
          <p>Dinner: {item.dinner}</p>
        </div>
      ))}
    </div>
  );
}
