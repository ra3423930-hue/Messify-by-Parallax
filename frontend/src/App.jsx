import { useEffect, useState } from "react";

function App() {
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchMenu() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/menu"
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to fetch menu");
        }

        setMenu(data);
      } catch (err) {
        setError(err.message);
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