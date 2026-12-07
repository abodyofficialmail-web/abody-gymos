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

export function trialBookingThanksEmail(input: {
  name: string;
  storeName: string;
  kindText: string;
  choices: [string, string, string];
}): { subject: string; text: string } {
  const [first, second, third] = input.choices;
  const store = `Abody${input.storeName}店`;
  return {
    subject: `【${store}】体験予約フォームを受け付けました`,
    text: `${input.name}様

体験予約フォームの送信ありがとうございます。

下記の内容で受け付けました。

【体験店舗】
${store}

【体験内容】
${input.kindText}

【ご希望日時】
第1希望：${first}
第2希望：${second}
第3希望：${third}

トレーナーから追ってご連絡いたします。
少々お待ちください。`,
  };
}
