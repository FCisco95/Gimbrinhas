import Image from "next/image";
import cream from "../../public/marca/logo-cream.png";
import { cn } from "@/lib/cn";

/** O logótipo do restaurante, sem alterações. Sempre em creme sobre verde-garrafa. */
export const Logo = ({ className }: { className?: string }) => <Image src={cream} alt="Gimbrinhas" priority className={cn("w-auto", className)} />;
