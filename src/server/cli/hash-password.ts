import { hashPassword } from "../auth/password";

const password = process.argv[2] ?? process.env.PANEL_PASSWORD;
if (!password) {
  console.error("用法: node dist/server/cli/hash-password.js '你的密码'");
  process.exit(1);
}
console.log(hashPassword(password));
