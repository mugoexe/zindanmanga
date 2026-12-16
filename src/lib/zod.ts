import { z } from "zod";

// Zod hızlanmak için eval dener, CSP bunu engeller. Şemalar kurulmadan önce
// kapatılmalı, bu yüzden tarayıcıya giden şemalar z'yi buradan alır.
z.config({ jitless: true });

export { z };
