import { hashPassword } from "../src/server/auth/password";

const password = process.argv[2] ?? process.env.PANEL_PASSWORD;
if (!password) {
  console.error("用法: npm run hash-password -- '你的密码'");
  process.exit(1);
}
console.log(hashPassword(password));
