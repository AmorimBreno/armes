slugify("  Hello   World! ") returns "--hello---world" but I expect "hello-world". Also accented chars get dropped instead of transliterated ("Café" should be "cafe"). Fix it.
