declare module 'pgpass' {
  interface ConnInfo { host?: string; port?: number | string; database?: string; user?: string }
  export default function pgPass(connInfo: ConnInfo, cb: (password: string | undefined) => void): void;
}
