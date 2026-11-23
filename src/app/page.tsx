import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/config/auth";

export default function Home() {
  redirect(LOGIN_PATH);
}
