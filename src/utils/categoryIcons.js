import {
  ArrowLeftRight,
  Briefcase,
  Building2,
  Car,
  CreditCard,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Lightbulb,
  Plane,
  Receipt,
  ShoppingBag,
  Tags,
  TrendingUp,
  Utensils,
} from "lucide-react";

const icons = {
  transfer: ArrowLeftRight,
  "debt payment": CreditCard,
  food: Utensils,
  groceries: Utensils,
  dining: Utensils,
  transportation: Car,
  transport: Car,
  travel: Plane,
  housing: House,
  rent: House,
  utilities: Lightbulb,
  bills: Receipt,
  healthcare: HeartPulse,
  health: HeartPulse,
  entertainment: Film,
  shopping: ShoppingBag,
  education: GraduationCap,
  salary: Briefcase,
  freelance: Briefcase,
  business: Building2,
  investment: TrendingUp,
  gift: Gift,
};

export function getCategoryIcon(category) {
  return icons[String(category || "").trim().toLowerCase()] || Tags;
}
