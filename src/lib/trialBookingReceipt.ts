export function trialBookingReceiptLine(input: {
  name: string;
  storeName: string;
  kindText: string;
  choices: [string, string, string];
}): string {
  const [first, second, third] = input.choices;
  return `${input.name}様

ご希望の日時をお送りいただきありがとうございます😊

下記の内容で確認させていただきます！

【体験店舗】
Abody${input.storeName}店

【体験内容】
${input.kindText}

【ご希望日時】
第1希望：${first}
第2希望：${second}
第3希望：${third}

空き枠を確認し、改めてご連絡させていただきますので、少々お待ちくださいませ🙇`;
}
