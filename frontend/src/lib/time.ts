export function getIndiaHour(date = new Date()) {
  const hour = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(date);

  return Number(hour) % 24;
}

export function getIndiaGreeting(date = new Date()) {
  const hour = getIndiaHour(date);
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
