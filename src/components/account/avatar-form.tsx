"use client";

import { removeAvatarAction, setAvatarAction } from "@/app/hesap/actions";
import { Avatar } from "@/components/account/avatar";
import { ImageForm } from "@/components/forms/image-form";
import tr from "@/messages/tr.json";

export function AvatarForm({
  name,
  image,
}: {
  name: string;
  image: string | null;
}) {
  return (
    <ImageForm
      preview={<Avatar name={name} image={image} />}
      hasImage={image !== null}
      upload={setAvatarAction}
      remove={removeAvatarAction}
      text={tr.account.avatar}
    />
  );
}
