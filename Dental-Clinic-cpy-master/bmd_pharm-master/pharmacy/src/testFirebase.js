import { db } from "./firebase";
import { collection, addDoc } from "firebase/firestore";

export const testAdd = async () => {
  try {
    await addDoc(collection(db, "medicines"), {
      name: "Panadol",
      price: 50,
      stock: 100
    });

    console.log("SUCCESS: Data added");
  } catch (error) {
    console.log("ERROR:", error);
  }
};