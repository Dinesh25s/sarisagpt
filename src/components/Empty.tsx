import { Mark } from "./Brand";
export default function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="center">
      <Mark />
      <h1>{title}</h1>
      <p>{children}</p>
    </section>
  );
}
