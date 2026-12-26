import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

function App() {
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchMenu() {
      const { data, error } = await supabase
        .from("mess_menu")
        .select("*");

      if (error) {
        setError(error.message);
      } else {
        setMenu(data);
      }
    }

    fetchMenu();
  }, []);

  return (
    <div>
      <h1>Messify 🍽️</h1>
      <h2>Today's Mess Menu</h2>

      {error && <p>{error}</p>}

      {menu.map((item) => (
        <div key={item.id}>
          <p>Date: {item.meal_date}</p>
          <p>Breakfast: {item.breakfast}</p>
          <p>Lunch: {item.lunch}</p>
          <p>Dinner: {item.dinner}</p>
        </div>
      ))}
    </div>
  );
}

export default App;