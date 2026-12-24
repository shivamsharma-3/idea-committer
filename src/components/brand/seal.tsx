export function Seal({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="-8 -8 168 150"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Off Paper"
      fillRule="evenodd"
    >
      <path className="fill-[#996021] dark:fill-[#edc584]" d="M51 11C20 15 0 44 0 73C0 101 18 118 44 118C72 118 103 94 109 54Q112 21 84 14L83 19C99 43 79 112 44 112C6 112 21 27 50 17Z" />
      <path className="fill-[#101d25] dark:fill-[#f6f1e6]" fillRule="nonzero" d="M46 0H104C169 0 156 76 94 76C67 76 43 68 29 93C40 60 70 68 94 68C133 68 143 5 103 5H80L63 101Q60 125 74 127V129H25V127Q38 125 42 101L56 20Q59 5 46 2Z" />
    </svg>
  );
}
