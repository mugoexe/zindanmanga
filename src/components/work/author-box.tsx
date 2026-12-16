import { Avatar } from "@/components/account/avatar";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

export function AuthorBox({
  name,
  username,
  image,
  bio,
}: {
  name: string;
  username: string;
  image: string | null;
  bio?: string | null;
}) {
  return (
    <section
      aria-labelledby="yazar-baslik"
      className="rounded-lg bg-card p-6 lg:sticky lg:top-24"
    >
      <h2 id="yazar-baslik" className="text-xl font-semibold tracking-tight">
        {tr.workPage.author}
      </h2>
      <div className="mt-4 flex items-center gap-4">
        <Avatar name={name} image={image} className="size-14 text-xl" />
        <div className="min-w-0">
          <p className="font-semibold wrap-break-word">{name}</p>
          <p className="truncate text-sm text-muted-foreground">@{username}</p>
        </div>
      </div>
      {bio && (
        <p className="mt-4 line-clamp-6 text-sm leading-relaxed wrap-break-word whitespace-pre-line">
          {bio}
        </p>
      )}
      <ButtonLink
        href={`/yazar/${username}`}
        variant="outline"
        className="mt-5"
      >
        {tr.workPage.profile}
      </ButtonLink>
    </section>
  );
}
