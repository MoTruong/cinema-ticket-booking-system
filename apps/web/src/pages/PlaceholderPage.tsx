/** Generic lazy-loaded placeholder for routes whose UI screens are scheduled in upcoming tasks. */
export function createPlaceholderComponent(title: string, description: string) {
  return function PlaceholderRoute() {
    return (
      <section className="mx-auto max-w-2xl space-y-2 py-6">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </section>
    );
  };
}
