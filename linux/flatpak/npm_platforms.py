"""Which lockfile packages npm installs on the platforms the Flatpak builds."""

# npm's names (lockfile "cpu") for x86_64 and aarch64.
CPUS = {"x64", "arm64"}


def foreign(package: dict) -> bool:
    """Whether npm skips this lockfile package on every platform we build for."""
    systems = package.get("os")
    cpus = package.get("cpu")
    return bool(systems and "linux" not in systems) or bool(cpus and not CPUS & set(cpus))
