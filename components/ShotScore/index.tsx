type Props = { 
    label: string; 
    score: number; 
    size?: number 
};

export function ShotScore({ label, score, size = 120 }: Props) {
    const r = 45;
    const circumference = 2 * Math.PI * r;
    const pct = Math.min(100, Math.max(0, score)); // keep the ring sane on bad input

    return (
        <div className="flex flex-col items-center">
            <svg width={size} height={size} viewBox="0 0 100 100">
             {/* track */}
                <circle cx="50" cy="50" r={r} fill="none"
                    stroke="currentColor" className="text-zinc-200 dark:text-zinc-800"
                    strokeWidth={8} />
                
                <circle cx="50" cy="50" r={r} fill="none"
                     stroke="currentColor" className="text-blue-500"
                strokeWidth={8}
                strokeLinecap="round"
                strokeDasharray={circumference}    
                strokeDashoffset={circumference * (1 - pct / 100)}
                transform="rotate(-90 50 50)"/>

                <text x="50" y="50" textAnchor="middle" dominantBaseline="central"
                      className="fill-zinc-900 text-2xl font-semibold dark:fill-zinc-100">
                        {Math.round(score)}
                </text>
            </svg>
            <span className="mt-1 text-sm text-zinc-500">{label}</span>
        </div>
    )
}