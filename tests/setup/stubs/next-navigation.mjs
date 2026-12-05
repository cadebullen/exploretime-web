// Stand-in for next/navigation in library tests.
export const useRouter = () => ({ push() {}, replace() {} });
export const useParams = () => ({});
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();
