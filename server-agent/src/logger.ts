function format(level: "INFO" | "ERROR", message: string) {
  return `[${new Date().toISOString()}] ${level} ${message}`;
}

export const logger = {
  info: (message: string) => console.log(format("INFO", message)),
  error: (message: string) => console.error(format("ERROR", message)),
};
