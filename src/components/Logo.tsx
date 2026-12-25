// The ant logo: black on light pages, white on dark pages. It is decorative; the text next to it is the name.
export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" fill="currentColor" className={`text-black dark:text-white ${className}`}>
      <path d="M0 46H143L178 104L146 110L126 76H0Z" />
      <path fillRule="evenodd" d="M39 181C95 128 140 104 180 104C226 104 254 135 254 182C254 193 253 203 251 212L182 259C140 259 95 234 39 181ZM149 162V192H179V162Z" />
      <circle cx="243" cy="276" r="63.5" />
      <ellipse cx="383" cy="310" rx="113" ry="76" />
      <path d="M187 304L175 333L126 309L75 436H37V466H96L142 350L191 374L209 329Z" />
      <path d="M275 331L330 466H385V436H349L325 376L300 300Z" />
      <path d="M420 382L453 466H512V436H473L448 372Z" />
    </svg>
  );
}
